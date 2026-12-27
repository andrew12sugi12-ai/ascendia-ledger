import path from "path";

// Uploads live on the server disk. On Docker/Railway, mount a persistent
// volume at this path (UPLOAD_DIR) so files survive redeploys.
export const UPLOAD_ROOT = process.env.UPLOAD_DIR || path.join(process.cwd(), "uploads");
export const PAYMENTS_DIR = path.join(UPLOAD_ROOT, "payments");
export const EXPENSE_REQUESTS_DIR = path.join(UPLOAD_ROOT, "expense-requests");
export const DELIVERIES_DIR = path.join(UPLOAD_ROOT, "deliveries");
