/*

Words for chat: why something couldn't be sent, and names for people.

 */

export function problemText(problem) {
  switch(problem) {
    case 'not-logged-in': return 'Log in to chat.'
    case 'no-extension': return "Your Nostr browser extension isn't available right now."
    case 'unsupported-login': return "This kind of login can't sign yet."
    case 'rejected': return 'Signing was cancelled.'
    case 'wrong-key': return 'Your extension signed with a different key than the one you logged in with.'
    case 'no-relay': return "Couldn't reach any relay. Your message wasn't sent."
    default: return "Something went wrong. Your message wasn't sent."
  }
}

// A short stand-in name for someone without a profile.
export function shortKey(pubkey) {
  return pubkey.slice(0, 8)
}

// "Ana", "Ana and Bo", "Ana, Bo and 3 others"
export function peopleText(names) {
  if(names.length <= 1) return names[0] || ''
  if(names.length == 2) return `${names[0]} and ${names[1]}`
  const others = names.length - 2
  return `${names[0]}, ${names[1]} and ${others} ${others == 1 ? 'other' : 'others'}`
}
