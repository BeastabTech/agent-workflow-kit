export type IResponseStatus = 'success' | 'fail';

/** The shape of every answer, success or error. */
export class IResponseDto<T = unknown> {
  statusCode!: number;
  status!: IResponseStatus;
  message!: string;
  data!: T | null;
}
