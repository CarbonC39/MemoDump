{
  description = "MemoDump CLI server";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";

  outputs = { self, nixpkgs }:
    let
      forAllSystems = nixpkgs.lib.genAttrs [ "x86_64-linux" "aarch64-linux" "x86_64-darwin" "aarch64-darwin" ];
    in
    {
      packages = forAllSystems (system:
        let
          pkgs = nixpkgs.legacyPackages.${system};
          nodejs = pkgs.nodejs;
          buildGoModule = pkgs.buildGoModule;
        in
        rec {
          frontend = pkgs.buildNpmPackage {
            pname = "memodump-frontend";
            version = "0.3.0";
            src = ./frontend;
            inherit nodejs;
            npmDepsHash = "sha256-/8Pn15h8g5E505oRDnveX+v5EqFB0YHX2osLBtJw/U0=";
            buildPhase = "npm run build && npm run verify:server-build";
            installPhase = "mkdir -p $out && cp -r dist $out/dist";
          };

          memodump = buildGoModule {
            pname = "memodump";
            version = "0.3.0";
            src = ./.;
            vendorHash = "sha256-E3n7pIu49PlkhFXKcnO/hWrCw2uSnsSFdai6ozmjHJU=";

            preBuild = ''
              rm -rf frontend/dist
              cp -r ${frontend}/dist frontend/dist
            '';

            env.CGO_ENABLED = 0;
            ldflags = [ "-s" "-w" ];
            subPackages = [ "." ];
            doCheck = false;
            meta.mainProgram = "memodump";
          };

          default = memodump;
        });

      apps = forAllSystems (system: {
        default = {
          type = "app";
          program = "${self.packages.${system}.default}/bin/memodump";
        };
      });

      nixosModules.default = { config, lib, pkgs, ... }:
        let
          cfg = config.services.memodump;
        in
        {
          options.services.memodump = {
            enable = lib.mkEnableOption "the MemoDump server";

            package = lib.mkOption {
              type = lib.types.package;
              default = self.packages.${pkgs.stdenv.hostPlatform.system}.default;
              defaultText = lib.literalExpression "memodump.packages.\${pkgs.stdenv.hostPlatform.system}.default";
              description = "MemoDump package to run.";
            };

            dataDir = lib.mkOption {
              type = lib.types.str;
              default = "/var/lib/memodump";
              description = "Absolute path to the MemoDump data directory. A custom directory must be writable by the service.";
            };

            port = lib.mkOption {
              type = lib.types.port;
              default = 8080;
              description = "TCP port on which MemoDump listens.";
            };

            customCss = lib.mkOption {
              type = lib.types.nullOr lib.types.path;
              default = null;
              description = "Optional custom CSS file to inject.";
            };

            environmentFile = lib.mkOption {
              type = lib.types.nullOr lib.types.path;
              default = null;
              description = "Absolute path to a runtime environment file for authentication or S3 settings. Use a quoted string for secrets to keep the file outside the Nix store.";
            };

            openFirewall = lib.mkOption {
              type = lib.types.bool;
              default = false;
              description = "Whether to open the MemoDump TCP port in the firewall.";
            };
          };

          config = lib.mkIf cfg.enable {
            networking.firewall.allowedTCPPorts = lib.mkIf cfg.openFirewall [ cfg.port ];

            systemd.services.memodump = {
              description = "MemoDump server";
              wantedBy = [ "multi-user.target" ];
              serviceConfig = {
                DynamicUser = true;
                StateDirectory = "memodump";
                WorkingDirectory = "/var/lib/memodump";
                Environment = [
                  "MEMODUMP_DATA=${cfg.dataDir}"
                  "MEMODUMP_PORT=${toString cfg.port}"
                ];
                ExecStart = lib.escapeSystemdExecArgs (
                  [ "${cfg.package}/bin/memodump" ]
                  ++ lib.optionals (cfg.customCss != null) [ "--css" "${cfg.customCss}" ]
                );
                Restart = "on-failure";
                NoNewPrivileges = true;
                PrivateTmp = true;
                ProtectHome = true;
                ProtectSystem = "strict";
              } // lib.optionalAttrs (cfg.environmentFile != null) {
                EnvironmentFile = cfg.environmentFile;
              } // lib.optionalAttrs (cfg.dataDir != "/var/lib/memodump") {
                ReadWritePaths = [ cfg.dataDir ];
              };
            };
          };
        };

      devShells = forAllSystems (system:
        let
          pkgs = nixpkgs.legacyPackages.${system};
        in
        {
          default = pkgs.mkShell {
            packages = [
              pkgs.go
              pkgs.nodejs
              pkgs.gopls
              pkgs.pkg-config
            ];
          };
        });
    };
}
