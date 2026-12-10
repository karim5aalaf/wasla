/** Public demo deployments: visitors can try everything except changing keys and team accounts. */
export const DEMO_MODE = process.env.DEMO_MODE === "true";

export const DEMO_LOGIN = {
  email: process.env.DEMO_EMAIL || "demo@wasla.app",
  password: process.env.DEMO_PASSWORD || "demo1234",
};
