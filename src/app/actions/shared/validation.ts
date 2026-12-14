/**
 * Validation utilities for Server Actions
 * Note: This file does NOT have "use server" because these are helper functions,
 * not Server Actions themselves
 */

/**
 * Validates that required form fields are present
 * Throws an error if any field is missing
 */
export function validateFormData(
  formData: FormData,
  requiredFields: string[],
): void {
  const missing = requiredFields.filter((field) => !formData.get(field));
  if (missing.length > 0) {
    throw new Error(`Missing required fields: ${missing.join(", ")}`);
  }
}
