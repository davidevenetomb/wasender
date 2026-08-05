import type { NextFunction, Request, Response } from "express";
import { config } from "../config/env.js";

export function apiKeyAuth(req: Request, res: Response, next: NextFunction): void {
  const header = req.header("Authorization");
  const token = header?.startsWith("Bearer ") ? header.slice("Bearer ".length) : undefined;

  if (token !== config.ADMIN_API_KEY) {
    res.status(401).json({ error: "unauthorized" });
    return;
  }

  next();
}
