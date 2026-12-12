# The 4.1.5 fixture builds only the daemon. Web assets come from the local read-only mount.
FROM debian:trixie-slim@sha256:8aa5a7bf5a1955bddbe7d74fcdd0b91ab30e74362a8b73af672b0481b35b44a0 AS base
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl \
    && rm -rf /var/lib/apt/lists/*

FROM base AS build
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential cmake libcurl4-openssl-dev libssl-dev ninja-build xz-utils
WORKDIR /src
RUN curl -fLsS --retry 3 https://github.com/transmission/transmission/releases/download/4.1.5/transmission-4.1.5.tar.xz -o source.tar.xz \
    && echo '187b86e72850fad36d0cc29ec8a7e7983668c497c674c09247be881efe386105  source.tar.xz' | sha256sum -c - \
    && tar -xJf source.tar.xz --strip-components=1
RUN cmake -S . -B build -G Ninja -DCMAKE_BUILD_TYPE=Release \
    -DENABLE_GTK=OFF -DENABLE_QT=OFF -DENABLE_TESTS=OFF -DENABLE_UTILS=OFF \
    -DINSTALL_WEB=OFF -DENABLE_NLS=OFF -DWITH_SYSTEMD=OFF \
    && cmake --build build --target transmission-daemon --parallel 4 \
    && strip build/daemon/transmission-daemon

FROM base
COPY --from=build /src/build/daemon/transmission-daemon /usr/bin/transmission-daemon
RUN transmission-daemon --version 2>&1 | grep -F '4.1.5'
ENTRYPOINT ["transmission-daemon"]
