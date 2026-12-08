from .aiib import AiibProjectProcurement
from .ppra import PpraActiveTenders
from .base import Connector, ConnectorContext
from .ocds import GenericOcdsApi, SouthAfricaEtendersApi, SouthAfricaEtendersBulk
from .worldbank import WorldBankAwards, WorldBankNotices

REGISTRY: dict[str, type[Connector]] = {
    c.key: c for c in (WorldBankNotices, WorldBankAwards, SouthAfricaEtendersApi, SouthAfricaEtendersBulk,
                       AiibProjectProcurement, GenericOcdsApi, PpraActiveTenders)
}

__all__ = ["REGISTRY", "Connector", "ConnectorContext"]
