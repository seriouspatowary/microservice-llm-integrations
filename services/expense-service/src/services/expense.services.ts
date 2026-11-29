import { pool } from "../config/database.js";
import { publishExpenseCreated } from "../config/rabbitmq.js";

export interface CreateExpenseInput {
  userId: string;
  title: string;
  amount: number;
  category?: string | undefined;
  description?: string | undefined;
  expenseDate?: string | undefined;
}

interface UpdateExpenseInput {
  id: string;
  userId: string;
  title?: string | undefined;
  amount?: number | undefined;
  description?: string | null | undefined;
}


interface DeleteExpenseInput {
  id: string;
  userId: string;
}




export async function createExpenseService(
  data: CreateExpenseInput
) {
  const {
    userId,
    title,
    amount,
    category,
    description,
    expenseDate,
  } = data;

  const query = `
    INSERT INTO expenses (
      user_id,
      title,
      amount,
      category,
      description,
      expense_date
    )
    VALUES (
      $1, $2, $3, $4, $5,
      COALESCE($6::date, CURRENT_DATE)
    )
    RETURNING
      id,
      user_id,
      title,
      amount,
      category,
      description,
      expense_date,
      created_at;
  `;

  const values = [
    userId,
    title,
    amount,
    category ?? null,
    description ?? null,
    expenseDate ?? null,
  ];

  const { rows } = await pool.query(query, values);

  const expense= rows[0];

   // Publish categorization event
  try {
    await publishExpenseCreated({
      id: expense.id,
      title: expense.title,
    });
  } catch (error) {
    console.error(
      "Failed to publish expense categorization event:",
      error
    );
  }

  return expense;
}



export async function getExpensesByUserId(userId: string) {
  const query = `
    SELECT
      id,
      user_id,
      title,
      amount,
      category,
      description,
      expense_date,
      created_at
    FROM expenses
    WHERE user_id = $1
    ORDER BY expense_date DESC, created_at DESC;
  `;

  const { rows } = await pool.query(query, [userId]);

  return rows;
}


export const getDashboardService = async (userId: string) => {
  const { rows } = await pool.query(
    `
    SELECT
      u.id,
      u.name,

      -- Current month total expenses
      (
        SELECT COALESCE(SUM(e.amount), 0)
        FROM expenses e
        WHERE e.user_id = u.id
          AND e.expense_date >= DATE_TRUNC('month', CURRENT_DATE)
          AND e.expense_date < DATE_TRUNC('month', CURRENT_DATE)
                               + INTERVAL '1 month'
      ) AS total_expense,

      -- Current month total income
      (
        SELECT COALESCE(SUM(i.amount), 0)
        FROM income i
        WHERE i.user_id = u.id
          AND i.income_date >= DATE_TRUNC('month', CURRENT_DATE)
          AND i.income_date < DATE_TRUNC('month', CURRENT_DATE)
                              + INTERVAL '1 month'
      ) AS total_income,

      -- Last 5 transactions (income + expenses)
      (
        SELECT COALESCE(
          JSON_AGG(t ORDER BY t.created_at DESC),
          '[]'::json
        )
        FROM (
          SELECT
            e.id,
            e.title,
            e.amount,
            e.category,
            e.expense_date AS transaction_date,
            e.created_at,
            'expense' AS type
          FROM expenses e
          WHERE e.user_id = u.id

          UNION ALL

          SELECT
            i.id,
            i.title,
            i.amount,
            i.category,
            i.income_date AS transaction_date,
            i.created_at,
            'income' AS type
          FROM income i
          WHERE i.user_id = u.id

          ORDER BY created_at DESC
          LIMIT 5
        ) t
      ) AS recent_transactions

    FROM users u
    WHERE u.id = $1
    `,
    [userId]
  );

  if (rows.length === 0) {
    return null;
  }

  const dashboard = rows[0];

  return {
    user: {
      id: dashboard.id,
      name: dashboard.name,
    },
    totalIncome: Number(dashboard.total_income),
    totalExpense: Number(dashboard.total_expense),
    totalSavings:
      Number(dashboard.total_income) -
      Number(dashboard.total_expense),
    recentTransactions: dashboard.recent_transactions,
  };
};







export async function updateExpenseService({
  id,
  userId,
  title,
  amount,
  description,
}: UpdateExpenseInput) {
  const query = `
    UPDATE expenses
    SET
      title = COALESCE($1, title),
      amount = COALESCE($2, amount),
      description = CASE
        WHEN $3::boolean THEN $4::text
        ELSE description
      END
    WHERE id = $5
      AND user_id = $6
    RETURNING
      id,
      user_id,
      title,
      amount,
      description,
      expense_date,
      created_at;
  `;

  const values = [
    title ?? null,
    amount ?? null,
    description !== undefined,
    description ?? null,
    id,
    userId,
  ];

  const result = await pool.query(query, values);

  return result.rows[0] ?? null;
}


export async function deleteExpenseService({id, userId}:DeleteExpenseInput) {

  const query = `DELETE FROM expenses WHERE id = $1 AND user_id = $2 RETURNING id,
      user_id,
      title,
      amount,
      description,
      expense_date,
      created_at;`;

  const result = await pool.query(query,[id, userId]);
  
  return result.rows[0] ?? null;
  

}