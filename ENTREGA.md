# NLS Shop | Entrega B2

Marketplace de ativos digitais com frontend, API Express e SQLite. A imagem `nls-shop:b2` contém a aplicação e a biblioteca do banco. O arquivo SQLite fica em volume persistente. O Deployment da loja usa uma réplica e estratégia Recreate para manter um escritor por banco.

## Executar com Docker Compose

Na raiz do repositório, com Docker em modo Linux e PowerShell, execute `./iniciar.ps1 compose`. A loja abre em http://localhost:3847, o Grafana em http://localhost:3000 e o Prometheus em http://localhost:9090. O script gera as credenciais em `.env` na primeira execução. Para o Grafana, use o usuário `admin` e o valor de `GRAFANA_PASSWORD`. A loja em modo de produção começa com o banco vazio. Cadastre um usuário pela interface. As contas de exemplo do README são usadas no modo de desenvolvimento e nos testes. Os pagamentos da loja são simulados.

## Executar com Kubernetes

Instale Docker, kind, kubectl e PowerShell. Execute `./iniciar.ps1 k8s`. O script prepara o cluster local `nls-b2`, carrega a imagem e aplica os recursos com Kustomize. Em dois terminais, execute:

```sh
kubectl --context kind-nls-b2 -n nls-b2 port-forward svc/shop 13847:3847
kubectl --context kind-nls-b2 -n nls-b2 port-forward svc/grafana 13000:3000
```

Abra http://localhost:13847 e http://localhost:13000. No Grafana, selecione **Dashboards → NLS → NLS Shop • Operação**.

## Métricas e alertas

O Prometheus coleta a cada 10 segundos. A aplicação expõe contadores HTTP por classe de resposta, CPU do processo e memória residente em `/metrics`. O dashboard usa cAdvisor no Compose e as métricas cAdvisor do kubelet no Kubernetes para calcular CPU em núcleos e memória em bytes por contêiner.

O Grafana avalia a disponibilidade a cada 10 segundos. Após 30 segundos de falha contínua, envia uma notificação HTTP ao serviço interno `avisos`. Para demonstrar no Compose, execute `docker compose stop shop`, aguarde cerca de um minuto e consulte `docker compose logs avisos`. Execute `docker compose start shop` para recuperar a loja. O receptor registra o disparo e a recuperação.

## Reprodução da entrega

A aba **Actions → Validar entrega B2** provisiona um cluster temporário, roda os testes e publica a imagem Docker compactada e os prints em **Artifacts → entrega-nls-shop**. Para importar a imagem exportada, execute `docker load -i nls-shop-b2.tar.gz`. Os manifestos estão em `infra/`, a instrumentação em `backend/middleware/metrics.js` e a configuração Compose em `compose.yaml`.


## Arquivos para o professor

O [repositório público](https://github.com/guilhcaribeiro-beep/nls-shop-b2) reúne o código de provisionamento. A [versão de entrega](https://github.com/guilhcaribeiro-beep/nls-shop-b2/releases/tag/b2) inclui o ZIP com o projeto, a imagem Docker exportada e as evidências.

| Evidência | O que conferir |
| --- | --- |
| [Cluster](evidencias/01-cluster.png) | Nó Ready e pods da aplicação |
| [Deployment](evidencias/02-deployment.png) | Réplicas disponíveis, serviços e volumes persistentes |
| [Dashboard no Kubernetes](evidencias/03-grafana.png) | Disponibilidade, tráfego HTTP, CPU e memória |
| [Alertas recebidos](evidencias/04-alertas.txt) | Eventos de indisponibilidade e recuperação no receptor |
| [Dashboard no Docker Compose](evidencias/05-grafana-compose.png) | Séries dos contêineres no Docker Desktop |

A [execução de validação](https://github.com/guilhcaribeiro-beep/nls-shop-b2/actions/runs/46098284178) aprovou 51 testes do backend e 16 do frontend, provisionou o Kubernetes, capturou o dashboard e verificou o disparo e a recuperação do alerta por webhook.
