/// <reference types="vitest/globals" />
import "@testing-library/jest-dom/vitest";

// Mock environment variables for tests
process.env.NEXT_PUBLIC_SITE_URL = "http://localhost:3000";

// Notes: never call a model or the claude CLI from tests.
process.env.SHOWROOM_NO_CLAUDE_CLI = "1";
delete process.env.BIFROST_API_KEY;
