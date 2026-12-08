import { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { JwtPayload, UserRole } from "../types/auth";

export interface AuthenticatedRequest extends Request {
  user?: JwtPayload;
}

export function getJwtSecret(): string {
  return process.env.JWT_SECRET || "lifelink_dev_secret_change_in_production";
}

/**
 * Verifies the Bearer JWT token from the Authorization header
 * and attaches the decoded user payload to req.user.
 */
export function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    res.status(401).json({ error: "Authentication required. Please log in." });
    return;
  }

  const token = authHeader.slice("Bearer ".length).trim();
  try {
    const decoded = jwt.verify(token, getJwtSecret()) as JwtPayload;
    req.user = decoded;
    next();
  } catch {
    res.status(401).json({ error: "Invalid or expired session. Please log in again." });
  }
}

/**
 * Restricts access to users whose role is in allowedRoles.
 */
export function requireRole(...allowedRoles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: "Authentication required." });
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({
        error: `Access denied. Required role: ${allowedRoles.join(" or ")}.`,
      });
      return;
    }
    next();
  };
}
