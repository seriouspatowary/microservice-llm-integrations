import { performance } from "node:perf_hooks";
import { pool } from "../config/db.js";
import { generateEmbedding } from "./embedding.service.js";
import type { KnowledgePermission } from "../constants/permissions.js";

export interface RetrievedChunk {
  documentId: string;
  title: string;
  chunkIndex: number;
  content: string;
  similarity: number;
}

export async function retrieveRelevantChunks(
  question: string,
  knowledgePermissions: readonly KnowledgePermission[],
  limit = 5
): Promise<RetrievedChunk[]> {


  if (knowledgePermissions.length === 0) {
      return [];
    }
  const totalStart = performance.now();

  // console.log("[Retrieval] Function started");

  try {
    // console.log("[Retrieval] Starting embedding generation...");

    const embeddingStart = performance.now();

    const embedding = await generateEmbedding(
      question.trim(),
      "RETRIEVAL_QUERY"
    );

    const embeddingTime = performance.now() - embeddingStart;

    // console.log("[Retrieval] Embedding generation completed", {
    //   dimensions: embedding.length,
    //   duration: `${embeddingTime.toFixed(2)} ms`,
    // });

    const vector = `[${embedding.join(",")}]`;

    // console.log("[Retrieval] Vector prepared");

    // console.log("[Retrieval] Starting PostgreSQL query...");

    const queryStart = performance.now();

    const result = await pool.query<RetrievedChunk>(
      `
      SELECT
        d.id AS "documentId",
        d.title,
        c.chunk_index AS "chunkIndex",
        c.content,
        1 - (c.embedding <=> $1::vector) AS similarity
      FROM public.document_chunks c
      JOIN public.documents d
        ON d.id = c.document_id
      WHERE d.status = 'completed'
        AND c.embedding IS NOT NULL
        AND d.required_permission = ANY($2::text[])
      ORDER BY c.embedding <=> $1::vector
      LIMIT $3
      `,
      [
        vector,
        knowledgePermissions,
        Math.min(Math.max(limit, 1), 10)
      ]
    );

    const queryTime = performance.now() - queryStart;

    // console.log("[Retrieval] PostgreSQL query completed", {
    //   rows: result.rowCount,
    //   duration: `${queryTime.toFixed(2)} ms`,
    // });

    const chunks: RetrievedChunk[] = result.rows.map((row) => ({
      ...row,
      similarity: Number(row.similarity),
    }));

    // console.table(
    //   chunks.map((chunk) => ({
    //     documentId: chunk.documentId,
    //     chunkIndex: chunk.chunkIndex,
    //     similarity: chunk.similarity.toFixed(4),
    //   }))
    // );

    const totalTime = performance.now() - totalStart;

    // console.log("\n========== RETRIEVAL PERFORMANCE ==========");

    // console.table({
    //   "Embedding Generation": {
    //     ms: embeddingTime.toFixed(2),
    //     seconds: (embeddingTime / 1000).toFixed(3),
    //   },
    //   "PostgreSQL Query": {
    //     ms: queryTime.toFixed(2),
    //     seconds: (queryTime / 1000).toFixed(3),
    //   },
    //   "Total Retrieval": {
    //     ms: totalTime.toFixed(2),
    //     seconds: (totalTime / 1000).toFixed(3),
    //   },
    // });

    // console.log("[Retrieval] Returning chunks:", chunks.length);

    return chunks;
  } catch (error) {
    console.error("[Retrieval] Failed:", error);

    console.error(
      `[Retrieval] Failed after ${(
        (performance.now() - totalStart) / 1000
      ).toFixed(3)} seconds`
    );

    throw error;
  }
}