import { gemini } from "../config/gemini.js";

const MODEL_ID =
    process.env.GEMINI_EMBEDDING_MODEL || "gemini-embedding-001";

const EMBEDDING_DIMENSION = 768;

type EmbeddingTask = "RETRIEVAL_DOCUMENT" | "RETRIEVAL_QUERY";

export async function generateEmbedding(
    text: string,
    taskType: EmbeddingTask = "RETRIEVAL_DOCUMENT"
): Promise<number[]> {
    const cleanedText = text.trim();

    if (!cleanedText) {
        throw new Error("Text cannot be empty");
    }

    const response = await gemini.models.embedContent({
        model: MODEL_ID,
        contents: cleanedText,
        config: {
            taskType,
            outputDimensionality: EMBEDDING_DIMENSION,
        },
    });

    const embedding = response.embeddings?.[0]?.values;

    if (
        !embedding ||
        embedding.length !== EMBEDDING_DIMENSION ||
        !embedding.every(Number.isFinite)
    ) {
        throw new Error("Invalid embedding generated");
    }

    const magnitude = Math.sqrt(
        embedding.reduce((sum, value) => sum + value * value, 0)
    );

    if (!Number.isFinite(magnitude) || magnitude === 0) {
        throw new Error("Invalid embedding magnitude");
    }

    return embedding.map((value) => value / magnitude);
}