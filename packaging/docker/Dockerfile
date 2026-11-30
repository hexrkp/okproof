# okproof in a container: the npm package of the given version on a pinned Node base.
#   docker build -t okproof/okproof:0.4.0 --build-arg OKPROOF_VERSION=0.4.0 packaging/docker
#   docker run --rm -v "$PWD:/work" okproof/okproof:0.4.0 check
# The base image is pinned by digest (node:22-alpine); Dependabot's docker ecosystem can keep it current.
FROM node:22-alpine@sha256:1314fb30ec37592d5845e5a160d522c0e680972aa534549940b8d73bde88481a

ARG OKPROOF_VERSION=0.4.0

LABEL org.opencontainers.image.title="okproof" \
      org.opencontainers.image.description="Checks a pull request against its issue's acceptance criteria, criterion by criterion." \
      org.opencontainers.image.source="https://github.com/okproof/okproof" \
      org.opencontainers.image.url="https://okproof.github.io/okproof/" \
      org.opencontainers.image.licenses="Apache-2.0" \
      org.opencontainers.image.version="${OKPROOF_VERSION}"

# okproof has no runtime dependencies. --ignore-scripts: nothing runs at install time.
RUN npm install --global --ignore-scripts "okproof@${OKPROOF_VERSION}" \
 && npm cache clean --force

USER node
WORKDIR /work
ENTRYPOINT ["okproof"]
CMD ["--help"]
