# API rate limiting

Ordinary mapped API controller actions and Identity endpoints share a fixed-window allowance of **100
requests per 60 seconds per client IP address**. Requests above the allowance
are rejected immediately with HTTP `429`, an `ApiErrorResponse` JSON body, and
a `Retry-After` header containing the seconds until the next window. There is
no request queue. Client applications handle the `429` response and decide how
to display the message and when to retry using `Retry-After`.

`/health`, static frontend assets, image downloads under `/api/images/`, and OpenAPI are outside this policy. An IP's
allowance is shared across controller routes and HTTP methods. People sharing
a public IP also share an allowance.

## Configuration

Change `RateLimiting.PermitLimit` and `RateLimiting.WindowSeconds` in
`backend/API/appsettings.json`, then rebuild/restart the API. Both values must
be positive. The middleware is registered and applied in `backend/API/Program.cs`;
the policy and rejection response are in
`backend/API/Extensions/RateLimitingExtensions.cs`. The small per-IP counter is
in `backend/API/RateLimiting/AccurateFixedWindowRateLimiter.cs`; it returns the
actual time left in the current window so the frontend countdown does not
restart a full 60-second wait on every rejection.

The default limiter stores counters in the API process. Counters reset on API
restart and are independent between replicas. Multiple API instances would
require a shared limiter if the allowance must apply across the deployment;
the existing Redis connection does not provide this automatically.

## nginx and client addresses

Ordinary `/api/` traffic first passes through nginx's **shared 150 requests per
minute** allowance, keyed on `$server_name` across all client IPs. nginx allows
a burst of 100 excess requests without delay. This is separate from the API's
100-request fixed window for each IP. A gateway rejection returns JSON and
`Retry-After: 5`; the API returns the remaining seconds in its per-IP window,
rounded up. The existing frontend uses either response to show its cooldown.

Image downloads under `/api/images/` bypass nginx's request limiter and the
application's API policy. Image upload and edit controller actions still count
as ordinary API requests. Exact POST `/api/stripewebhooks` uses a separate nginx
allowance of 20 requests per second with burst 100 and bypasses the ordinary
application allowance. SignalR has its own application concurrency policy
(20 concurrent requests/connections per IP by default); its connection requests
still pass through nginx's ordinary API allowance.

nginx replaces incoming `X-Forwarded-For` with its TCP client's address. The API
processes one forwarding hop and trusts the nginx IP supplied through
`ReverseProxy__KnownProxies__0`, as well as ASP.NET Core's default loopback
proxies. It does not trust arbitrary forwarding headers.

Compose connects nginx and the API over a dedicated proxy network. Its
defaults are `PROXY_SUBNET=172.30.0.0/29`, `NGINX_PROXY_IP=172.30.0.2`, and
`API_PROXY_IP=172.30.0.3`. Both container addresses are reserved to prevent
dynamic allocation from using nginx's trusted address. If that subnet overlaps
another local network, set these values in `.env` to an unused subnet and two
distinct addresses inside it, then recreate the services. These
defaults also work with an existing `.env` that does not contain the new keys.

This configuration assumes nginx is the public entry point. If a trusted load
balancer or CDN is added in front of nginx, configure its real client IP handling
before relying on per-IP limits.

## Compose networks and proxy trust

These settings have two responsibilities: connect the containers through Docker
networks, and tell the API which proxy's forwarded headers it can trust. nginx
forwards client addresses; the ASP.NET Core middleware enforces the rate limit.

### Define the networks

This block belongs at the top level of `docker-compose.yml`, alongside
`services`, `secrets`, and `volumes`:

```yaml
networks:
  backend:
    driver: bridge
  proxy:
    driver: bridge
    ipam:
      config:
        - subnet: ${PROXY_SUBNET:-172.30.0.0/29}
```

| Setting | Meaning |
| --- | --- |
| `backend` / `proxy` | Names of two separate Docker networks. |
| `driver: bridge` | Creates a virtual network connecting containers on this Docker host. |
| `ipam` | IP Address Management: controls how Docker assigns addresses. |
| `config` | A list of address-pool configurations. |
| `subnet` | Defines the address range for the network. |

The proxy subnet defaults to `172.30.0.0/29`, which covers `172.30.0.0` through
`172.30.0.7`. Some addresses are reserved for networking. The fixed container
addresses `.2` and `.3` belong to this range.

Defining a network does not attach every container to it. Each service declares
which networks it joins.

### Connect nginx to the proxy network

Inside the nginx service:

```yaml
networks:
  proxy:
    ipv4_address: ${NGINX_PROXY_IP:-172.30.0.2}
```

This connects nginx to `proxy` and assigns `172.30.0.2` by default. That is the
nginx container's address. Each visitor's address travels separately in the
`X-Forwarded-For` request header.

### Connect the API to both networks

Inside the API service:

```yaml
networks:
  backend:
  proxy:
    ipv4_address: ${API_PROXY_IP:-172.30.0.3}
```

`backend:` connects the API to the backend network with an automatically assigned
address. `proxy:` connects it to the proxy network with the fixed address
`172.30.0.3`. The API therefore has an address on each network.

The API communicates with nginx through `proxy`, and with SQL Server and Redis
through `backend`. nginx still connects to `api:8080`; Docker's internal DNS
resolves the service name on their shared network.

```mermaid
flowchart LR
    Client["Browser / API client"] -->|"HTTPS"|Nginx
    subgraph Proxy["proxy network: 172.30.0.0/29"]
        Nginx["nginx<br/>172.30.0.2"] -->|"HTTP to api:8080<br/>X-Forwarded-For: client IP"|API["API<br/>172.30.0.3 on proxy<br/>automatic address on backend"]
    end
    API -->|"backend network"|SQL["SQL Server"]
    API -->|"backend network"|Redis["Redis"]
```

The fixed API address prevents Docker from automatically assigning it nginx's
reserved `.2` address when the API starts first. Fixed container addresses are
the trust configuration chosen here; rate limiting itself does not require a
fixed API address. See [Docker networking documentation](https://docs.docker.com/compose/how-tos/networking/).

### Pass trusted-proxy configuration into the API

This setting belongs under the API's `environment`, separate from its `networks`:

```yaml
services:
  api:
    environment:
      ReverseProxy__KnownProxies__0: ${NGINX_PROXY_IP:-172.30.0.2}
```

Docker passes the environment variable into the API container. ASP.NET Core
interprets double underscores as configuration levels, and `0` as the first
array entry:

```text
ReverseProxy -> KnownProxies -> entry 0: 172.30.0.2
```

`ForwardedHeadersExtensions.cs` reads this configuration and adds nginx's address
to `KnownProxies`. Sharing a Docker network establishes connectivity; the API
separately checks whether it trusts the connection source to supply forwarded
headers. The default loopback trust also remains enabled.

For example, the API initially sees the connection coming from nginx at
`172.30.0.2`, with the visitor address in `X-Forwarded-For`. After
`UseForwardedHeaders()` processes that trusted header, the rate limiter reads
the visitor's address from `HttpContext.Connection.RemoteIpAddress` and checks
that visitor IP's allowance. Trusting nginx does not exempt these requests from
the limit. See [ASP.NET Core proxy documentation](https://learn.microsoft.com/en-us/aspnet/core/host-and-deploy/proxy-load-balancer?view=aspnetcore-10.0).

### Read the variable expressions

`${VARIABLE:-default}` means: use the variable's value when it is defined and
nonempty; otherwise use the default. For example,
`${NGINX_PROXY_IP:-172.30.0.2}` uses the configured `NGINX_PROXY_IP`, falling back
to `172.30.0.2`.

| Variable | Purpose |
| --- | --- |
| `PROXY_SUBNET` | Defines the proxy network's address range. |
| `NGINX_PROXY_IP` | Assigns nginx's address and supplies the API's trusted-proxy entry. |
| `API_PROXY_IP` | Assigns the API's own address on the proxy network. |

Compose reads `.env` for variable substitution. Only values explicitly passed
through `environment` or `env_file` become container environment variables.

## Apply and verify

From the repository root, run `make up` to rebuild the images and recreate the
services using the existing startup process. No database migration is needed.

With the default HTTPS port and a fresh allowance:

```sh
for i in $(seq 1 101); do
  curl --silent --output /dev/null --write-out '%{http_code}\n' \
    --cacert secrets/certs/dev.crt https://localhost:8443/api/products
done
curl --include --cacert secrets/certs/dev.crt https://localhost:8443/api/products
curl --include --cacert secrets/certs/dev.crt https://localhost:8443/health
```

The first 100 controller requests should succeed if the API and database are
healthy and all requests fit within one window; the next request should return
`429`. Browser requests from the same IP also count. Inspect `Retry-After`, wait
for that interval, and verify a controller request succeeds again. `/health`
should remain available throughout.
