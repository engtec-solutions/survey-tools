Feature: Results against the chosen accuracy
  As a surveyor
  I want to see at once whether my traverse is acceptable
  So that I know whether I must measure something again

  Scenario Outline: The Bowditch checks use the chosen limits
    Given the example "link-traverse"
    When I enter "<k>" in "settings.k"
    And I enter "<ratio>" in "settings.min_ratio"
    And I use the "bowditch" tool
    Then the check "Angular misclosure" shows "17.3″" and is a <angular>
    And the check "Accuracy ratio" shows "1 in 56 825" and is a <linear>
    And the overall result is a <overall>

    Examples:
      | k  | ratio | angular | linear | overall |
      | 10 | 10000 | pass    | pass   | pass    |
      | 5  | 10000 | fail    | pass   | fail    |
      | 10 | 60000 | pass    | fail   | fail    |

  Scenario: Good observations pass the least squares checks
    Given the example "link-traverse"
    When I use the "least-squares" tool
    Then the check "Variance factor" shows "1.00" and is a pass
    And the overall result is a pass

  Scenario: Least squares names the observation to check first
    Given the example "link-traverse"
    When I enter "135.366" in "rows.1.dist"
    And I use the "least-squares" tool
    Then the overall result is a fail
    And the observation to check first is in "rows.1.dist"

  Scenario: One leg between two known points has nothing for least squares to adjust
    Given a traverse with one leg between two known points
    When I use the "least-squares" tool
    Then the tool explains that there is no solution

  Scenario: The plan shows the misclosure that the results give
    Given the example "link-traverse"
    When I use the "bowditch" tool
    Then the misclosure on the plan is 0.0115 m
    And the plan has no error ellipses

  Scenario: The least squares plan has an error ellipse at each new station
    Given the example "link-traverse"
    When I use the "least-squares" tool
    Then the plan has 4 error ellipses

  Scenario: The plan grows while the observations are entered
    Given the example "link-traverse"
    When I enter "" in "rows.2.dist"
    Then the unfinished plan reaches "T2"
