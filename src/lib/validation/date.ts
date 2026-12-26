import { z } from "zod";

// The range catches a half-typed year (typing 2026 passes through 0002, 0020 and
// 0202) before it is saved into the books.
const EARLIEST = new Date("2000-01-01");
const LATEST = new Date("2100-01-01");

/** A required calendar date. */
export const dateField = z
  .date({ error: "Pick a date" })
  .min(EARLIEST, "Check the year")
  .max(LATEST, "Check the year");
