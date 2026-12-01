import express from 'express';
import cookieParser from 'cookie-parser';
export const app = express();
app.use(cookieParser('cookie-secret-123'));
