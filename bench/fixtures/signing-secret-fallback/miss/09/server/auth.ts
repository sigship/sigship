import jwt from 'jsonwebtoken';
import { getSecret } from './secrets';
export const sign = async (sub: string) => jwt.sign({ sub }, await getSecret('jwt'));
