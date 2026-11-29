import { pool } from "../config/database.js";

type MonthlyReportRow = {
  category: string;
  total_amount: string;
};

export const generateMonthlyReport = async (
  userId: string,
  month: string
) => {
  // Example: month = "2026-11"
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    throw new Error("Invalid month format. Use YYYY-MM");
  }

  const startDate = `${month}-01`;

  const date = new Date(`${startDate}T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + 1);

  const endDate = date.toISOString().slice(0, 10);

  const { rows } = await pool.query<MonthlyReportRow>(
    `
    SELECT
      COALESCE(category, 'Uncategorized') AS category,
      SUM(amount) AS total_amount
    FROM expenses
    WHERE user_id = $1
      AND expense_date >= $2::date
      AND expense_date < $3::date
    GROUP BY COALESCE(category, 'Uncategorized')
    ORDER BY total_amount DESC
    `,
    [userId, startDate, endDate]
  );

  const categories = rows.map((row) => ({
    category: row.category,
    totalAmount: Number(row.total_amount)
  }));

  const totalExpense = categories.reduce(
    (sum, item) => sum + item.totalAmount,
    0
  );

  return {
    month,
    totalExpense: Number(totalExpense.toFixed(2)),
    categories
  };
};