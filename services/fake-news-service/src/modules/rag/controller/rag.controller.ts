
import type { Request, Response } from "express";
import { uploadToStorage } from "../../../services/storage.service.js";
import { extractText } from "../../../rag/extraction.service.js";
import { createDocument, deleteDocumentRecord, findDocument, listDocuments } from "../../../services/document.service.js";
import { pool } from "../../../config/db.js";
import { processDocument } from "../../../rag/ingestion.service.js";
import { supabase } from "../../../config/supabase.js";
import { retrieveRelevantChunks } from "../../../rag/retrieval.service.js";
import { generateAnswer } from "../../../rag/llm.service.js";
import { performance } from "node:perf_hooks";
import { getKnowledgePermissions } from "../../../utils/knowledgePermissions.js";
import { uploadDocumentSchema } from "../../../validators/rag.schema.js";


const BUCKET = "rag-documents";

export async function uploadDocumentController(
  req: Request,
  res: Response
): Promise<void> {
  if (!req.auth) {
    res.status(401).json({
      success: false,
      message: "Unauthorized",
    });
    return;
  }

  if (!req.file) {
    res.status(400).json({
      success: false,
      message: "File is required",
    });
    return;
  }

  const validation = uploadDocumentSchema.safeParse(req.body);

  if (!validation.success) {
    res.status(400).json({
      success: false,
      message: "Invalid document upload data",
      errors: validation.error.issues,
    });
    return;
  }

  const { title, requiredPermission } = validation.data;

  if (!req.auth.permissions.includes(requiredPermission)) {
    res.status(403).json({
      success: false,
      message: "You do not have permission to upload documents to this category",
    });
    return;
  }

  const documentTitle = title || req.file.originalname;

  let uploaded: Awaited<ReturnType<typeof uploadToStorage>> | null = null;
  let documentCreated = false;

  try {
    const text = await extractText(
      req.file.buffer,
      req.file.mimetype
    );

    uploaded = await uploadToStorage(req.file);

    await createDocument({
      id: uploaded.documentId,
      title: documentTitle,
      fileName: uploaded.fileName,
      storagePath: uploaded.storagePath,
      mimeType: uploaded.mimeType,
      fileSize: uploaded.fileSize,
      uploadedBy: req.auth.sub,
      requiredPermission,
    });

    documentCreated = true;

    await pool.query(
      `UPDATE public.documents
       SET status = 'processing', updated_at = NOW()
       WHERE id = $1`,
      [uploaded.documentId]
    );

    const client = await pool.connect();
    let chunkCount = 0;

    try {
      await client.query("BEGIN");

      chunkCount = await processDocument(
        text,
        uploaded.documentId,
        client
      );

      await client.query(
        `UPDATE public.documents
         SET status = 'completed', updated_at = NOW()
         WHERE id = $1`,
        [uploaded.documentId]
      );

      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }

    res.status(201).json({
      success: true,
      message: "Document processed successfully",
      data: {
        documentId: uploaded.documentId,
        title: documentTitle,
        requiredPermission,
        status: "completed",
        chunkCount,
      },
    });
  } catch (error) {
    console.error("RAG upload failed:", error);

    if (uploaded) {
      if (documentCreated) {
        try {
          await pool.query(
            `UPDATE public.documents
             SET status = 'failed', updated_at = NOW()
             WHERE id = $1 AND status <> 'completed'`,
            [uploaded.documentId]
          );
        } catch (dbError) {
          console.error("Failed to update document status:", dbError);
        }
      } else {
        const { error: cleanupError } = await supabase.storage
          .from(BUCKET)
          .remove([uploaded.storagePath]);

        if (cleanupError) {
          console.error("Storage cleanup failed:", cleanupError);
        }
      }
    }

    res.status(500).json({
      success: false,
      message: "Document processing failed",
    });
  }
}
export async function listDocumentsController(
    _req: Request,
    res: Response
): Promise<void> {
    try {
        const documents = await listDocuments();

        res.json({ success: true, data: documents });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: "Failed to list documents" });
    }
}

export async function deleteDocumentController(
    req: Request,
    res: Response
): Promise<void> {
    try {
        const id = req.params.id;

        if (typeof id !== "string") {
            res.status(400).json({ message: "Invalid document ID" });
            return;
        }

        const document = await findDocument(id);

        if (!document) {
            res.status(404).json({ message: "Document not found" });
            return;
        }

        if (document.status === "processing") {
            res.status(409).json({
                message: "Cannot delete a document while processing",
            });
            return;
        }

        const { error } = await supabase.storage
            .from(BUCKET)
            .remove([document.storage_path]);

        if (error) {
            throw error;
        }

        await deleteDocumentRecord(id);

        res.json({
            success: true,
            message: "Document deleted successfully",
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: "Document deletion failed" });
    }
}



export async function askController(
  req: Request,
  res: Response
): Promise<void> {
  const totalStart = performance.now();

  // res.once("finish", () => {
  //   const responseTime = performance.now() - totalStart;

  //   console.log(
  //     `[RAG] Response finished in ${(responseTime / 1000).toFixed(3)} seconds`
  //   );
  // });

  try {
    // console.log("\n========== RAG REQUEST STARTED ==========");

    if (!req.auth) {
      res.status(401).json({
        success: false,
        message: "Unauthorized",
      });
      return;
        }
        const knowledgePermissions = getKnowledgePermissions(
      req.auth.permissions
    );

    if (knowledgePermissions.length === 0) {
      res.status(403).json({
        success: false,
        message: "You do not have permission to access the knowledge base",
      });
      return;
    }

    const validationStart = performance.now();

    const { question } = req.body ?? {};

    if (typeof question !== "string") {
      res.status(400).json({
        success: false,
        message: "Question must be a string",
      });
      return;
    }

    const normalizedQuestion = question.trim();

    if (
      normalizedQuestion.length < 3 ||
      normalizedQuestion.length > 2000
    ) {
      res.status(400).json({
        success: false,
        message: "Question must contain 3 to 2000 characters",
      });
      return;
    }

    const validationTime = performance.now() - validationStart;

    // console.log("[RAG] Starting document retrieval...");

    const retrievalStart = performance.now();

  const chunks = await retrieveRelevantChunks(
    normalizedQuestion,
    knowledgePermissions,
    5
  );

    const retrievalTime = performance.now() - retrievalStart;

    // console.log(
    //   `[RAG] Retrieval completed in ${(retrievalTime / 1000).toFixed(3)} seconds`
    // );

    // console.log("[RAG] Retrieved chunks:", chunks.length);

    let answer = "No relevant information found in uploaded documents.";
    let generationTime = 0;

    if (chunks.length > 0) {
      // console.log("[RAG] Starting LLM answer generation...");

      const generationStart = performance.now();

      answer = await generateAnswer(
        normalizedQuestion,
        chunks
      );

      generationTime = performance.now() - generationStart;

      // console.log(
      //   `[RAG] LLM generation completed in ${(generationTime / 1000).toFixed(3)} seconds`
      // );
    }

    const responseStart = performance.now();

    const response = {
      success: true,
      question: normalizedQuestion,
      answer,
      sources: chunks.map((chunk, index) => ({
        source: index + 1,
        documentId: chunk.documentId,
        title: chunk.title,
        chunkIndex: chunk.chunkIndex,
        similarity: chunk.similarity,
      })),
    };

    const responsePreparationTime =
      performance.now() - responseStart;

    const totalTime = performance.now() - totalStart;

    // console.log("\n========== RAG PERFORMANCE SUMMARY ==========");

    // console.table({
    //   "Request Validation": {
    //     milliseconds: validationTime.toFixed(2),
    //     seconds: (validationTime / 1000).toFixed(3),
    //   },
    //   "Document Retrieval": {
    //     milliseconds: retrievalTime.toFixed(2),
    //     seconds: (retrievalTime / 1000).toFixed(3),
    //   },
    //   "LLM Answer Generation": {
    //     milliseconds: generationTime.toFixed(2),
    //     seconds: (generationTime / 1000).toFixed(3),
    //   },
    //   "Response Preparation": {
    //     milliseconds: responsePreparationTime.toFixed(2),
    //     seconds: (responsePreparationTime / 1000).toFixed(3),
    //   },
    //   "Total Execution": {
    //     milliseconds: totalTime.toFixed(2),
    //     seconds: (totalTime / 1000).toFixed(3),
    //   },
    // });

    // console.log("=============================================\n");

    res.setHeader(
      "Server-Timing",
      [
        `retrieval;dur=${retrievalTime.toFixed(2)}`,
        `llm;dur=${generationTime.toFixed(2)}`,
        `total;dur=${totalTime.toFixed(2)}`,
      ].join(", ")
    );

    res.status(200).json(response);
  } catch (error) {
    const failedAfter = performance.now() - totalStart;

    console.error("[RAG] Question failed:", error);

    console.error(
      `[RAG] Failed after ${(failedAfter / 1000).toFixed(3)} seconds`
    );

    res.status(500).json({
      success: false,
      message: "Failed to generate answer",
    });
  }
}