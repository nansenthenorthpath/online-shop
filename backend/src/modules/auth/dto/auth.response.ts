export class UserResponse {
  id: string;
  email: string;
  role: 'CUSTOMER' | 'MANAGER' | 'ADMIN';
}

export class AccessTokenResponse {
  accessToken: string;
}
