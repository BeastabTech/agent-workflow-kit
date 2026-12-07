import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsEmail, IsEnum, IsInt, IsOptional, IsString, Length, Max, MaxLength, Min, MinLength } from 'class-validator';
import constants from 'common-libs/constants';
import { UserRole } from 'common-libs/user-roles';

const { password, pagination } = constants();

// Swagger reads most of a DTO by itself, but it cannot see a database enum: name it, so the API
// description (and the frontend types generated from it) say 'ADMIN' | 'USER' and not "object".
const roleDoc = { enum: UserRole, enumName: 'UserRole' };

/** A user as the API shows it. There is no password hash here, so it can never be sent by mistake. */
export class UserDto {
  id!: string;
  email!: string;
  name!: string;
  @ApiProperty(roleDoc)
  role!: UserRole;
  /** false = switched off by an admin: cannot sign in, and is signed out everywhere. */
  isActive!: boolean;
  createdAt!: Date;
  updatedAt!: Date;
}

export class UsersPageDto {
  items!: UserDto[];
  /** Send this back as `cursor` to get the next page. null on the last page. */
  nextCursor!: string | null;
}

export class CreateUserDto {
  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(password.minLength)
  @MaxLength(password.maxLength)
  password!: string;

  @IsString()
  @Length(1, 80)
  name!: string;

  @ApiPropertyOptional(roleDoc)
  @IsOptional()
  @IsEnum(UserRole)
  role?: UserRole;
}

export class UpdateUserDto {
  @IsOptional()
  @IsString()
  @Length(1, 80)
  name?: string;

  @ApiPropertyOptional(roleDoc)
  @IsOptional()
  @IsEnum(UserRole)
  role?: UserRole;

  /** Admin only. false signs the user out on every device at once. */
  @IsOptional()
  // Validate exactly what was sent. The pipe's implicit conversion would turn any text, even
  // "false", into true before the check below sees it.
  @Transform(({ obj }) => obj.isActive)
  @IsBoolean()
  isActive?: boolean;
}

export class ListUsersQueryDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(pagination.maxLimit)
  limit?: number;

  @IsOptional()
  @IsString()
  cursor?: string;

  @ApiPropertyOptional(roleDoc)
  @IsOptional()
  @IsEnum(UserRole)
  role?: UserRole;
}
