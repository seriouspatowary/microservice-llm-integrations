import "dotenv/config";
import express from "express";
import authRoutes from "./routes/auth.routes.js";
import cookieParser from "cookie-parser";
import { AppError } from "./utils/AppError.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { sendResponse } from "./utils/apiResponse.js";



const app = express();


app.use(express.json());
app.use(cookieParser())


app.get("/", (_req, res) => {
  res.send("Hello from Auth Service!");
});

app.get("/health", (_req, res) => {
  sendResponse(res, 200, "Auth service is healthy")
});

app.use("/api/auth", authRoutes);

app.use((req, res, next)=>{
    next(new AppError("Route not found", 404))
})
app.use(errorHandler)



export default app;