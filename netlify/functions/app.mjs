// Netlify entry point: every request that is not a file in public/ is sent here
// (see netlify.toml) and handed to the Express app.
import serverless from 'serverless-http';
import { connectLambda } from '@netlify/blobs';
import app from '../../src/app.js';

const run = serverless(app, { binary: ['image/*'] });

export const handler = async (event, context) => {
  process.env.PHOTO_STORE ||= 'netlify-blobs';
  if (event.blobs) connectLambda(event); // lets Netlify Blobs (product photos) work inside this function
  return run(event, context);
};
