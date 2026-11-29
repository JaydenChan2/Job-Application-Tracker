// Small input parsers for request bodies. Each returns `undefined` when the
// field was not provided (leave unchanged), `null` when it was cleared, or the
// parsed value. Invalid input throws a ValidationError (sent back as a 400).

export class ValidationError extends Error {
  status = 400;
}

export function optionalText(value: unknown, field: string, maxLength: number) {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== "string") throw new ValidationError(`${field} must be a string`);
  const trimmed = value.trim();
  if (trimmed.length > maxLength) {
    throw new ValidationError(`${field} must be at most ${maxLength} characters`);
  }
  return trimmed || null;
}

export function requiredText(value: unknown, field: string, maxLength: number) {
  const text = optionalText(value, field, maxLength);
  if (!text) throw new ValidationError(`${field} is required`);
  return text;
}

// Only http(s) links are allowed so a stored URL can't become a
// `javascript:` link when rendered in an <a href>.
export function optionalUrl(value: unknown, field: string) {
  const text = optionalText(value, field, 2000);
  if (!text) return text;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`;
  try {
    const url = new URL(withScheme);
    if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error();
    return url.toString();
  } catch {
    throw new ValidationError(`${field} must be a valid http(s) URL`);
  }
}

// Accepts "YYYY-MM-DD" or a full ISO timestamp.
export function optionalDate(value: unknown, field: string) {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  if (typeof value !== "string") throw new ValidationError(`${field} must be a date string`);
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new ValidationError(`${field} must be a valid date`);
  return date;
}
