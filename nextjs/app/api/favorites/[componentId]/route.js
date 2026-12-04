import { fail, getStore, noContent, withUser } from '../../../../lib/api.js';

const COMPONENT_ID = /^[a-z0-9][a-z0-9-]{0,79}$/;

export const PUT = withUser(async (_request, context, { user }) => {
  const { componentId } = await context.params;
  if (!COMPONENT_ID.test(componentId)) return fail('Invalid component ID.', 400);
  const store = await getStore();
  await store.addFavorite(user.id, componentId);
  return noContent();
});

export const DELETE = withUser(async (_request, context, { user }) => {
  const { componentId } = await context.params;
  if (!COMPONENT_ID.test(componentId)) return fail('Invalid component ID.', 400);
  const store = await getStore();
  await store.removeFavorite(user.id, componentId);
  return noContent();
});
