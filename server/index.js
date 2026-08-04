import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Load environment variables from the server directory Before importing app
dotenv.config({ path: join(__dirname, '.env') });

const { default: app } = await import('./app.js');

const port = process.env.PORT || 3005;

// Only listen if not running as a Vercel Function
if (process.env.NODE_ENV !== 'production' && !process.env.VERCEL) {
  app.listen(port, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${port}`);
  });
}

