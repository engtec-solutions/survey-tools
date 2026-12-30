Feature: Gross errors
  As a surveyor
  I want the calculator to point out a likely mistake
  So that I measure again and do not adjust a mistake

  Scenario Outline: An angle that is wrong by 1 minute is flagged
    Given a <kind> traverse with 5 legs and no errors
    And the angle at "S2" is increased by 60.0 seconds
    When the traverse is calculated
    Then the angular misclosure is 60.0 seconds
    And the angular misclosure is outside the limit
    And the chi-squared test is failed
    And the angle at "S2" is flagged
    And the most likely error is the angle at "S2"

    Examples:
      | kind |
      | link |
      | loop |

  Scenario Outline: A distance that is wrong by 0.1 m is flagged
    Given a <kind> traverse with 5 legs and no errors
    And the distance from "S1" to "S2" is increased by 0.100 m
    When the traverse is calculated
    Then the angular misclosure is 0.0 seconds
    And the linear misclosure is 0.1000 m
    And the chi-squared test is failed
    And the distance from "S1" to "S2" is flagged
    And the most likely error is the distance from "S1" to "S2"

    Examples:
      | kind |
      | link |
      | loop |

  # The largest standardised residual here is between 3 and 4.
  Scenario Outline: The residual limit can be chosen
    Given a link traverse with 5 legs and no errors
    And the distance from "S1" to "S2" is increased by <error> m
    And the residual limit is <limit>
    When the traverse is calculated
    Then <result>

    Examples:
      | error | limit | result                                       |
      | 0.016 | 4.0   | no observation is flagged                    |
      | 0.016 | 3.0   | the distance from "S1" to "S2" is flagged    |
