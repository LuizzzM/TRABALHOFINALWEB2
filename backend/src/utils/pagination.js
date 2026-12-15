// Compatibilidade: sem `page` nem `limit` a API segue devolvendo um array simples (contrato
// original); com qualquer um deles devolve { data, pagination }.
export function pageParams(query = {}, defaultOrder) {
  const paged = query.page !== undefined || query.limit !== undefined;
  const page = query.page ?? 1;
  const limit = query.limit ?? 10;
  const orderBy = query.sortBy ? { [query.sortBy]: query.sortOrder ?? 'asc' } : defaultOrder;
  return { paged, page, limit, skip: (page - 1) * limit, take: limit, orderBy };
}

export const pageResult = (data, total, { page, limit }) => ({
  data,
  pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
});

// Lista com ou sem paginação. `filters` já inclui o escopo de acesso do usuário: os filtros
// da query nunca sobrescrevem as restrições (o escopo é aplicado por último pelo chamador).
export async function listMaybePaged(repo, filters, query, defaultOrder) {
  const pg = pageParams(query, defaultOrder);
  if (!pg.paged) return repo.list({ ...filters, ...(pg.orderBy && { orderBy: pg.orderBy }) });
  const [items, total] = await Promise.all([
    repo.list({
      ...filters,
      skip: pg.skip,
      take: pg.take,
      ...(pg.orderBy && { orderBy: pg.orderBy }),
    }),
    repo.count(filters),
  ]);
  return pageResult(items, total, pg);
}
