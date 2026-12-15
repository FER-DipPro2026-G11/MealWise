// The user as sent to the client. googleEmail is null if no Google account
// is linked.
export function toPublicUser({
    id,
    username,
    googleEmail,
    hasPassword,
    hasAvatar,
}) {
    const avatarUrl = hasAvatar ? `/api/users/${id}/avatar` : null;
    return { id, username, avatarUrl, hasPassword, googleEmail };
}
