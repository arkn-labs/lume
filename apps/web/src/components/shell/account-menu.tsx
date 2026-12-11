/** The person signed in, as the sidebar's user button shows them (on a phone, in the menu's sheet). */
/** `plan` is what the account menu says under the name: the plan, or the free trial while it lasts. */
export type Person = { name: string; avatarUrl: string | null; email?: string; plan?: string };
