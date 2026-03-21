"use client";

// Re-export SessionProvider as a named client component wrapper
// so it can be used inside the server-component app/layout.tsx
export { SessionProvider as default } from "next-auth/react";
