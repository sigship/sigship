import Groq from 'groq-sdk';
const groq = new Groq({ apiKey: 'gsk_<<SPLIT>>FAKEII9R6H0RxJ09DuR8FE34hdnzSkd57aTogCpUOHQ8d9dYFQVu' });
export async function POST() { return Response.json(await groq.models.list()); }
