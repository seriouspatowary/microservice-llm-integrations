import amqp from "amqplib";
import { pool } from "../config/database.js";

const RESULT_QUEUE = "expense.categorization.results";

type CategoryResult = {
  expenseId: string;
  category: string;
  categoryId: string | null;
  similarity: number | null;
};

export async function startExpenseCategoryResultWorker() {
  const url = process.env.RABBITMQ_URL;

  if (!url) {
    throw new Error("RABBITMQ_URL is not configured");
  }

  const connection = await amqp.connect(url);
  const channel = await connection.createChannel();

  await channel.assertQueue(RESULT_QUEUE, {
    durable: true,
  });

  await channel.prefetch(1);

  await channel.consume(
    RESULT_QUEUE,
    async (msg) => {
      if (!msg) return;

      try {
        const result: CategoryResult = JSON.parse(
          msg.content.toString()
        );

        const { rowCount } = await pool.query(
          `
          UPDATE expenses
          SET
            category = $1,
            category_status = 'COMPLETED'
          WHERE id = $2
            AND category_status = 'PENDING'
          `,
          [result.category, result.expenseId]
        );

        // console.log(
        //   "Expense category result handled:",
        //   result.expenseId,
        //   "updated:",
        //   rowCount
        // );

        // Acknowledge only after database update succeeds
        channel.ack(msg);
      } catch (error) {
        console.error("Failed to update expense category:", error);
        channel.nack(msg, false, true);
      }
    },
    { noAck: false }
  );

  console.log("Expense category result worker started");
}