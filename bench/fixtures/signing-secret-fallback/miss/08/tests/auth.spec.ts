import jwt from 'jsonwebtoken';
test('sign', () => expect(jwt.sign({ sub: '1' }, 'test-secret')).toBeTruthy());
