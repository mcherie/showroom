import { validateFormData } from "../validation";

describe("validateFormData", () => {
  it("passes when all required fields are present", () => {
    const formData = new FormData();
    formData.set("name", "John Doe");
    formData.set("email", "john@example.com");

    expect(() => {
      validateFormData(formData, ["name", "email"]);
    }).not.toThrow();
  });

  it("passes when no fields are required", () => {
    const formData = new FormData();

    expect(() => {
      validateFormData(formData, []);
    }).not.toThrow();
  });

  it("passes when FormData has extra fields beyond required", () => {
    const formData = new FormData();
    formData.set("name", "John");
    formData.set("email", "john@example.com");
    formData.set("phone", "555-1234");

    expect(() => {
      validateFormData(formData, ["name", "email"]);
    }).not.toThrow();
  });

  it("throws naming the single missing field", () => {
    const formData = new FormData();
    formData.set("name", "John Doe");

    expect(() => {
      validateFormData(formData, ["name", "email"]);
    }).toThrow("Missing required fields: email");
  });

  it("throws naming all missing fields", () => {
    const formData = new FormData();
    formData.set("name", "John Doe");

    expect(() => {
      validateFormData(formData, ["name", "email", "message", "phone"]);
    }).toThrow("Missing required fields: email, message, phone");
  });

  it("treats empty string values as missing", () => {
    const formData = new FormData();
    formData.set("name", "");

    expect(() => {
      validateFormData(formData, ["name"]);
    }).toThrow("Missing required fields: name");
  });
});
