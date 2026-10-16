// Vercel Routing Middleware (file convention, framework "Other" — see vercel.json).
// Runs before every request, including static files; logic lives in edge/auth.ts.
import { next } from '@vercel/functions';
import { gate } from './edge/auth.ts';

export default async function middleware(request: Request): Promise<Response> {
  return (await gate(request, process.env.PREVIEW_PASSWORD)) ?? next();
}
