/**
 * WebSocket subpath (`@kwiva/http/ws`) — re-exports the WebSocket surface.
 *
 * @see defineWebSocket
 * @see WebSocketRegistry
 */
export {
	defineWebSocket,
	WebSocketRegistry,
	runUpgrade,
	createPeer,
	createMessage,
	type WebSocketHandler,
	type WebSocketPeer,
	type WebSocketMessage,
	type WebSocketRoute,
	type WebSocketUpgradeResult,
} from "../ws.js"
