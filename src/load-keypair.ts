import web3 from "@solana/web3.js";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";

export function loadKeypair(filepath?: string): web3.Keypair {

    if (!filepath) {
        throw new Error("Invalid file path")
    }
    if (!fs.existsSync(filepath)) {
        throw new Error(
            `keypair file not found: ${filepath}`
        );
    }

    let secret: number[];
    try {
        secret = JSON.parse(fs.readFileSync(filepath, "utf-8"));
    } catch {
        throw new Error(`keypair file is not valid JSON: ${filepath}`);
    }
    if (!Array.isArray(secret) || secret.length !== 64) {
        throw new Error(
            `keypair file must be a 64-byte JSON array (got length ${Array.isArray(secret) ? secret.length : "?"
            })`
        );
    }
    return web3.Keypair.fromSecretKey(Uint8Array.from(secret));
}
