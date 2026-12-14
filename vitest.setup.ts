/// <reference types="vitest/globals" />
import "@testing-library/jest-dom/vitest";

// Mock environment variables for tests
process.env.NEXT_PUBLIC_SITE_URL = "http://localhost:3000";
