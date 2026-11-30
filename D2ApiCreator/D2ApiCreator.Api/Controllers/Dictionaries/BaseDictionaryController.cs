using D2ApiCreator.Api.Security;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace D2ApiCreator.Api.Controllers.Dictionaries;

/// <summary>
/// Klasa bazowa dla kontrollerów słownikowych dostarczających dane zewnętrzne
/// Te kontrolery są wyłącznie do dostarczania danych słownikowych z aplikacji zewnętrznych,
/// nie zarządzają encjami utworzonymi w naszej aplikacji.
/// </summary>
[ApiController]
[Route("api/v{version:apiVersion}/dictionaries/[controller]")]
[Asp.Versioning.ApiVersion("1.0")]
[Produces("application/json")]
[Authorize(Policy = AuthorizationPolicies.RequireAppOperator)]
public abstract class BaseDictionaryController : ControllerBase
{
}
