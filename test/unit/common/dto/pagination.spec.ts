import 'reflect-metadata';
import { paginate, PaginationDto } from '../../../../src/common/dto/pagination.dto';

describe('paginate', () => {
  const dto = { page: 2, limit: 10, order: 'asc' } as PaginationDto;

  it('returns rows with meta', () => {
    const result = paginate([1, 2, 3], 25, dto);
    expect(result.data).toEqual([1, 2, 3]);
    expect(result.meta).toEqual({ page: 2, limit: 10, total: 25, totalPages: 3 });
  });

  it('handles empty results', () => {
    const result = paginate([], 0, { ...dto, page: 1 });
    expect(result.meta.totalPages).toBe(0);
  });
});
