Feature: Loop traverses and link traverses
  As a surveyor
  I want one calculator for both kinds of traverse
  So that I can use the same steps for each

  Scenario Outline: The examples are calculated
    Given the example file "<file>"
    When the traverse is calculated
    Then the traverse is a <kind>
    And the angular misclosure is within the limit
    And the accuracy ratio is better than 1 in 10000
    And the last leg ends exactly on the known end point
    And the least squares solution converges in fewer than 10 iterations
    And there are 3 degrees of freedom
    And no observation is flagged

    Examples:
      | file               | kind |
      | link-traverse.json | link |
      | loop-traverse.json | loop |

  Scenario Outline: A traverse with no errors needs no corrections
    Given a <kind> traverse with 5 legs and no errors
    When the traverse is calculated
    Then the traverse is a <kind>
    And every Bowditch correction is zero
    And every least squares residual is zero
    And both methods give the true positions

    Examples:
      | kind |
      | link |
      | loop |
