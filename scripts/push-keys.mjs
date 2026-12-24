#!/usr/bin/env node
/**
 * Print a VAPID keypair for a deployment's environment.
 *
 *   node scripts/push-keys.mjs
 *
 * Set the pair once per project (Vercel → Settings → Environment Variables) and
 * never regenerate it: every subscription is bound to the public key, so a new
 * keypair silently breaks every device already subscribed.
 */
import webpush from "web-push";

const { publicKey, privateKey } = webpush.generateVAPIDKeys();

console.log(`VAPID_PUBLIC_KEY=${publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${privateKey}`);
console.log("VAPID_SUBJECT=mailto:you@example.com");
