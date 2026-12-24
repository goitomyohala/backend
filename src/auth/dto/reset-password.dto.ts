import { IsString, Matches, MaxLength, MinLength } from 'class-validator';

// At least one lowercase, one uppercase, one digit.
export const PASSWORD_COMPLEXITY =
  /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/;

export class ResetPasswordDto {
  @IsString()
  token: string;

  @IsString()
  @MinLength(10)
  @MaxLength(128)
  @Matches(PASSWORD_COMPLEXITY, {
    message: 'password must contain uppercase, lowercase and a number',
  })
  password: string;
}
