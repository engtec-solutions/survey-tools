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
    And the check "Largest standardised residual" shows "1.61" and is a pass
    And the overall result is a pass

  Scenario Outline: The variance factor check says where its limit comes from
    Given the example "link-traverse"
    When I enter "<percent>" in "settings.chi_squared_percent"
    And I use the "least-squares" tool
    Then the limit of "Variance factor" is "≤ <factor>", with σ₀ "≤ <sigma0>"
    And "Variance factor" is explained by "Chi-squared test, <percent>%, 3 degrees of freedom"

    Examples:
      | percent | factor | sigma0 |
      | 10      | 2.08   | 1.44   |
      | 5       | 2.60   | 1.61   |
      | 2       | 3.28   | 1.81   |
      | 1       | 3.78   | 1.94   |

  Scenario: The residual limit can be chosen
    Given the example "link-traverse"
    When I enter "1.5" in "settings.residual_limit"
    And I use the "least-squares" tool
    Then the check "Largest standardised residual" shows "1.61" and is a fail
    And the limit of "Largest standardised residual" is "≤ 1.5"
    And the check "Variance factor" shows "1.00" and is a pass
    And the observation to check first is in "rows.3.angle"

  Scenario: A small variance factor passes with a note
    Given the example "link-traverse"
    When I enter "20" in "settings.angle_sec"
    And I enter "10" in "settings.dist_mm"
    And I use the "least-squares" tool
    Then the overall result is a pass
    And "Variance factor" has the note "σ₀ is below 0.6. The standard errors entered may be too large."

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
