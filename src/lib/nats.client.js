"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.NatsClient = void 0;
const tslib_1 = require("tslib");
const microservices_1 = require("@nestjs/microservices");
const common_1 = require("@nestjs/common");
const transport_node_1 = require("@nats-io/transport-node");
const nats_core_1 = require("@nats-io/nats-core");
const jetstream_1 = require("@nats-io/jetstream");
const rxjs_1 = require("rxjs");
const nats_codec_1 = require("./nats.codec");
class NatsClient extends microservices_1.ClientProxy {
    constructor(options = {}) {
        super();
        this.options = options;
        this.codec = options.codec || nats_codec_1.JSONCodec();
        this.logger = new common_1.Logger(this.constructor.name);
    }
    connect() {
        return tslib_1.__awaiter(this, void 0, void 0, function* () {
            if (this.connection) {
                return this.connection;
            }
            this.connection = yield this.createNatsConnection(this.options.connection);
            this.jetstreamClient = this.createJetStreamClient(this.connection);
            this.handleStatusUpdates(this.connection);
            this.logger.log(`Connected to ${this.connection.getServer()}`);
            return this.connection;
        });
    }
    close() {
        return tslib_1.__awaiter(this, void 0, void 0, function* () {
            if (this.connection) {
                yield this.connection.drain();
                this.connection = undefined;
                this.jetstreamClient = undefined;
            }
        });
    }
    createJetStreamClient(connection) {
        return jetstream_1.jetstream(connection);
    }
    createNatsConnection(options = {}) {
        return transport_node_1.connect(options);
    }
    getConnection() {
        return this.connection;
    }
    getJetStreamClient() {
        return this.jetstreamClient;
    }
    handleStatusUpdates(connection) {
        var e_1, _a;
        return tslib_1.__awaiter(this, void 0, void 0, function* () {
            try {
                for (var _b = tslib_1.__asyncValues(connection.status()), _c; _c = yield _b.next(), !_c.done;) {
                    const status = _c.value;
                    const data = typeof status.data === "object" ? JSON.stringify(status.data) : status.data;
                    const message = `(${status.type}): ${data}`;
                    switch (status.type) {
                        case "ping":
                        case "reconnecting":
                        case "staleConnection":
                            this.logger.debug(message);
                            break;
                        case "disconnect":
                        case "error":
                            this.logger.error(message);
                            break;
                        case "reconnect":
                            this.logger.log(message);
                            break;
                        case "ldm":
                            this.logger.warn(message);
                            break;
                        case "update":
                            this.logger.verbose(message);
                            break;
                    }
                }
            }
            catch (e_1_1) { e_1 = { error: e_1_1 }; }
            finally {
                try {
                    if (_c && !_c.done && (_a = _b.return)) yield _a.call(_b);
                }
                finally { if (e_1) throw e_1.error; }
            }
        });
    }
    /**
     * The packet's metadata as NATS headers, as Nest's own ClientNats sends it
     * (Nest 12.6, ClientProxy#setOnDispatchHook): instrumentation such as a
     * tracer puts a trace id there, and the consumer reads it back from
     * NatsContext#getHeaders(). Undefined when there is none, so a packet
     * without metadata is published exactly as before. A key or value NATS
     * cannot carry (a line break, a colon in a key) fails the call, as it does
     * with ClientNats.
     */
    createHeaders(metadata) {
        if (metadata === null || typeof metadata !== "object") {
            return undefined;
        }
        const entries = Object.entries(metadata).filter(([, value]) => value !== undefined && value !== null);
        if (entries.length === 0) {
            return undefined;
        }
        const headers = nats_core_1.headers();
        for (const [key, value] of entries) {
            headers.set(key, String(value));
        }
        return headers;
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    dispatchEvent(packet) {
        return tslib_1.__awaiter(this, void 0, void 0, function* () {
            if (!this.jetstreamClient) {
                throw new Error("JetStream not connected!");
            }
            const payload = this.codec.encode(packet.data);
            const subject = this.normalizePattern(packet.pattern);
            const headers = this.createHeaders(packet.metadata);
            yield this.jetstreamClient.publish(subject, payload, headers ? { headers } : undefined);
        });
    }
    publish(packet, callback) {
        if (!this.connection) {
            throw new Error("NATS not connected!");
        }
        const payload = this.codec.encode(packet.data);
        const subject = this.normalizePattern(packet.pattern);
        const headers = this.createHeaders(packet.metadata);
        this.connection
            .request(subject, payload, headers ? { headers } : undefined)
            .then((encoded) => this.codec.decode(encoded.data))
            .then((packet) => callback(packet))
            .catch((err) => callback({ err }));
        // No teardown function needed as the subscription is handled for us, so return noop
        return rxjs_1.noop;
    }
}
exports.NatsClient = NatsClient;
