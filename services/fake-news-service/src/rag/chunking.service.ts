const DEFAULT_CHUNK_SIZE = 800;
const DEFAULT_OVERLAP = 120;

export function chunkText(
    text: string,
    chunkSize: number = DEFAULT_CHUNK_SIZE,
    overlap: number = DEFAULT_OVERLAP
): string[] {
    if (!text.trim()) {
        return [];
    }

    if (
        !Number.isInteger(chunkSize) ||
        !Number.isInteger(overlap) ||
        chunkSize <= 0 ||
        overlap < 0 ||
        overlap >= chunkSize
    ) {
        throw new Error("Invalid chunk size or overlap");
    }

    const cleanedText = text
        .replace(/\r\n?/g, "\n")
        .replace(/[ \t]+/g, " ")
        .replace(/\n{3,}/g, "\n\n")
        .trim();

    const chunks: string[] = [];

    let start = 0;

    while (start < cleanedText.length) {
        let end = Math.min(
            start + chunkSize,
            cleanedText.length
        );

        if (end < cleanedText.length) {
            const minEnd = start + Math.floor(chunkSize * 0.6);

            const separators = ["\n\n", "\n", ". ", "? ", "! ", " "];

            for (const separator of separators) {
                const boundary = cleanedText.lastIndexOf(
                    separator,
                    end - separator.length
                );

                if (boundary >= minEnd) {
                    end = boundary + separator.length;
                    break;
                }
            }
        }

        const chunk = cleanedText.slice(start, end).trim();

        if (chunk) {
            chunks.push(chunk);
        }

        if (end >= cleanedText.length) {
            break;
        }

        let nextStart = Math.max(start + 1, end - overlap);

        if (overlap > 0) {
            while (
                nextStart < end &&
                !/\s/.test(cleanedText.charAt(nextStart - 1))
            ) {
                nextStart++;
            }
        }

        start = nextStart;
    }

    return chunks;
}