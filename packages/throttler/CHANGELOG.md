## 0.1.0-beta.1 (2026-12-28)

### 🚀 Features

- **webserver:** accept route decorators on an action held by a property ([aa23eb7](https://github.com/alliage-framework/framework/commit/aa23eb7))
- **rest-api:** add implement(), which types an action from its contract ([b48fb65](https://github.com/alliage-framework/framework/commit/b48fb65))
- **rest-api:** let an action return the response of its contract without declaring it ([2c2a205](https://github.com/alliage-framework/framework/commit/2c2a205))
- **rest-api:** give the contracts to the webserver sandbox with routesOf ([f1030d2](https://github.com/alliage-framework/framework/commit/f1030d2))
- **webserver-sandbox:** expose a method for each route, named after it ([debca6f](https://github.com/alliage-framework/framework/commit/debca6f))
- **rest-api:** type the requests of the webserver sandbox with the contracts ([ada3b03](https://github.com/alliage-framework/framework/commit/ada3b03))
- **rest-api:** convert oRPC contracts with fromORPCContract ([0d32a1b](https://github.com/alliage-framework/framework/commit/0d32a1b))
- **service-loader:** type the names of the services of the application ([0c1e109](https://github.com/alliage-framework/framework/commit/0c1e109))
- **module-installer:** type the names of the modules registered by a path ([027f924](https://github.com/alliage-framework/framework/commit/027f924))
- **service-loader:** add the services build task, which compiles the list of services ([387ed04](https://github.com/alliage-framework/framework/commit/387ed04))
- **service-loader:** compile the list of services to JavaScript for production ([7b95434](https://github.com/alliage-framework/framework/commit/7b95434))
- **builder:** add the config task, which compiles the configuration ([bd07699](https://github.com/alliage-framework/framework/commit/bd07699))
- **config-loader:** compile the configuration to JavaScript for production ([d09298d](https://github.com/alliage-framework/framework/commit/d09298d))
- **queue:** declare jobs once and type both sides ([c0fadeb](https://github.com/alliage-framework/framework/commit/c0fadeb))
- **queue-nats:** add the NATS JetStream adapter of the queue ([0142345](https://github.com/alliage-framework/framework/commit/0142345))
- **queue-rabbitmq:** add the RabbitMQ adapter of the queue ([59c9fac](https://github.com/alliage-framework/framework/commit/59c9fac))
- **queue:** add the queue module and its BullMQ adapter ([535f8d3](https://github.com/alliage-framework/framework/commit/535f8d3))
- **response-cache:** leave the requests with credentials out of the cache by default ([6852552](https://github.com/alliage-framework/framework/commit/6852552))
- **response-cache:** add the response cache module ([749902d](https://github.com/alliage-framework/framework/commit/749902d))
- **throttler:** add the throttler module ([6de796e](https://github.com/alliage-framework/framework/commit/6de796e))
- **guard:** add the guard module ([abf6f2c](https://github.com/alliage-framework/framework/commit/abf6f2c))
- **cache:** add the cache module ([54859bf](https://github.com/alliage-framework/framework/commit/54859bf))

### 🩹 Fixes

- **ci:** read the client id of the release app from the variables ([901dbac](https://github.com/alliage-framework/framework/commit/901dbac))
- **ci:** push a release as the release app of the organization ([09ca597](https://github.com/alliage-framework/framework/commit/09ca597))
- **ci:** push a release with a token that may write to the protected branch ([34cb0d9](https://github.com/alliage-framework/framework/commit/34cb0d9))
- **ci:** let the Release workflow version without publishing ([87c549f](https://github.com/alliage-framework/framework/commit/87c549f))
- **rest-api:** do not validate a request another listener already answered ([aabecfa](https://github.com/alliage-framework/framework/commit/aabecfa))

### 🔥 Performance

- **module-installer:** load glob only when files are copied ([9b64e89](https://github.com/alliage-framework/framework/commit/9b64e89))
- **module-installer:** load the YAML parser only when a file is merged ([6bcd9b1](https://github.com/alliage-framework/framework/commit/6bcd9b1))

### ❤️ Thank You

- Claude