import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Idempotent } from 'common-libs/idempotency';
import { Auth, User, UserEntity } from 'common-libs/jwt';
import { UserRole } from 'common-libs/user-roles';
import { CreateUserDto, ListUsersQueryDto, UpdateUserDto, UserDto, UsersPageDto } from './dto/user.dto';
import { UserService } from './user.service';

@ApiTags('Users')
@Controller({ path: 'users', version: '1' })
export class UserController {
  constructor(private readonly userService: UserService) {}

  @Get('')
  @Auth(UserRole.ADMIN)
  getUsers(@Query() query: ListUsersQueryDto): Promise<UsersPageDto> {
    return this.userService.getUsers(query);
  }

  @Post('')
  @Auth(UserRole.ADMIN)
  @Idempotent() // a double click on "Add user" must not try to create the user twice
  createUser(@User() user: UserEntity, @Body() dto: CreateUserDto): Promise<UserDto> {
    return this.userService.createUser(user, dto);
  }

  // @Auth() without a role on the next two: a user may read and rename themselves. The service decides.
  @Get(':id')
  @Auth()
  getUser(@User() user: UserEntity, @Param('id', ParseUUIDPipe) id: string): Promise<UserDto> {
    return this.userService.getUser(user, id);
  }

  @Patch(':id')
  @Auth()
  updateUser(@User() user: UserEntity, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateUserDto): Promise<UserDto> {
    return this.userService.updateUser(user, id, dto);
  }

  @Delete(':id')
  @Auth(UserRole.ADMIN)
  @HttpCode(200)
  removeUser(@User() user: UserEntity, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.userService.removeUser(user, id);
  }
}
