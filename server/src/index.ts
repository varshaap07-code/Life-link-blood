import express, { Request, Response } from "express";
import cors from "cors";
import dotenv from "dotenv";
import { checkDatabaseConnection } from "./db";
import { ensureSchema } from "./db/init";
import authRoutes from "./routes/auth";
import donorRoutes from "./routes/donors";
import bloodBankRoutes from "./routes/bloodBanks";
import requestRoutes, {
  expandStaleSearchingRequests,
} from "./routes/requests";
import notificationRoutes from "./routes/notifications";

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT) || 5000;

const allowedOrigins = (process.env.CLIENT_ORIGIN || "")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: allowedOrigins.length > 0 ? allowedOrigins : true,
  })
);
app.use(express.json());

app.get("/", (_req: Request, res: Response) => {
  res.json({
    app: "LifeLink Blood API",
    phase: 6,
    status: "running",
  });
});

app.get("/api/health", async (_req: Request, res: Response) => {
  const db = await checkDatabaseConnection();
  res.json({
    status: "ok",
    backend: "Express + TypeScript",
    smsMode: process.env.SMS_MODE || "mock",
    database: db,
  });
});

app.use("/api/auth", authRoutes);
app.use("/api/donors", donorRoutes);
app.use("/api/blood-banks", bloodBankRoutes);
app.use("/api/requests", requestRoutes);
app.use("/api/notifications", notificationRoutes);

async function startServer(): Promise<void> {
  try {
    await ensureSchema();
    console.log("PostgreSQL schema verified.");
  } catch (error) {
    console.error("Failed to initialize database schema:", error);
  }

  // Check every 60s for active requests ready to auto-expand (5 -> 15 -> 30 -> 50 km).
  setInterval(() => {
    void expandStaleSearchingRequests().catch((err) =>
      console.error("Auto radius expansion check failed:", err)
    );
  }, 60_000);

  app.listen(PORT, () => {
    console.log(`LifeLink Blood server running on http://localhost:${PORT}`);
  });
}

void startServer();
