import { Router, Request, Response } from 'express';
import { exec } from 'child_process';
import { promisify } from 'util';
import * as fs from 'fs';
import * as path from 'path';

const execAsync = promisify(exec);
const router = Router();

router.post('/api/ai-editor/apply', async (req: Request, res: Response) => {
  try {
    const { filePath, content, commitMessage } = req.body;
    if (!filePath || typeof filePath !== 'string') {
      return res.status(400).json({ success: false, error: 'Invalid file path' });
    }
    const fullPath = path.resolve(process.cwd(), filePath);
    if (!fullPath.startsWith(process.cwd())) {
      return res.status(403).json({ success: false, error: 'Access denied' });
    }
    const dir = path.dirname(fullPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(fullPath, content || '', 'utf8');
    res.json({ success: true, message: 'File updated successfully' });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

export default router;