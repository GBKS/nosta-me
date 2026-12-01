import { cleanName } from '@/helpers/chat/room.js'

/*

The rooms you've been in, kept in this browser so you can go back to them.
Each one holds the room's key, like the link does. Nothing about them is
sent anywhere.

 */

const STORAGE_KEY = 'chatRooms'
const RETURN_KEY = 'chatReturn'

export function listRooms() {
  try {
    const list = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]')
    return Array.isArray(list) ? list.filter(room => room && typeof room.code == 'string') : []
  } catch(error) {
    return []
  }
}

function save(list) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list))
  } catch(error) {
    // Private mode; the list just won't be remembered
  }
}

// Adds a room, or updates its name and when it was last opened. The most
// recently opened room comes first.
export function rememberRoom(code, name = '', now = Date.now()) {
  const list = listRooms()
  const old = list.find(room => room.code == code)
  const room = { code, name: cleanName(name) || (old && old.name) || '', opened: now }
  save([room, ...list.filter(entry => entry.code != code)])
  return room
}

export function forgetRoom(code) {
  save(listRooms().filter(room => room.code != code))
}

// Logging in loses the part of the link after #, so the room is kept for
// the trip to the login page and back.
export function setReturnRoom(code) {
  try {
    sessionStorage.setItem(RETURN_KEY, code)
  } catch(error) {
    // Then the room list will have to do
  }
}

export function takeReturnRoom() {
  try {
    const code = sessionStorage.getItem(RETURN_KEY)
    sessionStorage.removeItem(RETURN_KEY)
    return code
  } catch(error) {
    return null
  }
}
