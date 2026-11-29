import amqp from "amqplib";
import { predictExpenseCategory } from "../services/expense-category.service.js";

const EXPENSE_QUEUE = "expense.categorization";
const RESULT_QUEUE = "expense.categorization.results";

type ExpenseMessage = {
  expenseId: string;
  title: string;
};

export async function startExpenseCategoryWorker() {
  const url = process.env.RABBITMQ_URL;

  if (!url) {
    throw new Error("RABBITMQ_URL is not configured");
  }

  const connection = await amqp.connect(url);
  const channel = await connection.createConfirmChannel();

  await channel.assertQueue(EXPENSE_QUEUE, {
    durable: true,
  });

  await channel.assertQueue(RESULT_QUEUE, {
    durable: true,
  });

  // Process one AI job at a time
  await channel.prefetch(1);

  // console.log("Expense category worker started");

  await channel.consume(
    EXPENSE_QUEUE,
    async (msg) => {
      if (!msg) return;

      try {
        const expense: ExpenseMessage = JSON.parse(
          msg.content.toString()
        );

        // console.log("Processing expense:", expense.title);

        const prediction = await predictExpenseCategory(
          expense.title
        );

        const result = {
          expenseId: expense.expenseId,
          category: prediction.category,
          categoryId: prediction.categoryId,
          similarity: prediction.similarity,
        };

        // Publish result for Expense Service
        channel.sendToQueue(
          RESULT_QUEUE,
          Buffer.from(JSON.stringify(result)),
          {
            persistent: true,
            contentType: "application/json",
          }
        );

        // Wait until RabbitMQ confirms result publication
        await channel.waitForConfirms();

        // Acknowledge original job only after result is published
        channel.ack(msg);

        console.log("Categorization completed:", result);

      } catch (error) {
        console.error("Categorization failed:", error);

        // For initial testing, requeue the failed job.
        channel.nack(msg, false, true);
      }
    },
    { noAck: false }
  );
}