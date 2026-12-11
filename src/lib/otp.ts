import crypto from "crypto";

export const hashOtp = (cnId: string, otp: string) => crypto.createHmac("sha256", process.env.JWT_SECRET || "x").update(`${cnId}:${otp}`).digest("hex");
