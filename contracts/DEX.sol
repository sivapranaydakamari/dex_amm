// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/security/ReentrancyGuard.sol";

contract DEX is ReentrancyGuard {
    // Token addresses
    address public tokenA;
    address public tokenB;

    // Pool reserves
    uint256 public reserveA;
    uint256 public reserveB;

    // LP token tracking (internal)
    uint256 public totalLiquidity;
    mapping(address => uint256) public liquidity;

    event LiquidityAdded(
        address indexed provider,
        uint256 amountA,
        uint256 amountB,
        uint256 liquidityMinted
    );

    event LiquidityRemoved(
        address indexed provider,
        uint256 amountA,
        uint256 amountB,
        uint256 liquidityBurned
    );

    event Swap(
        address indexed trader,
        address indexed tokenIn,
        address indexed tokenOut,
        uint256 amountIn,
        uint256 amountOut
    );

    /// @notice Initialize the DEX with two token addresses
    constructor(address _tokenA, address _tokenB) {
        tokenA = _tokenA;
        tokenB = _tokenB;
    }

   function addLiquidity(uint256 amountA, uint256 amountB) external nonReentrant returns (uint256 liquidityMinted) {
        require(amountA > 0 && amountB > 0, "Invalid amounts");

        IERC20(tokenA).transferFrom(msg.sender, address(this), amountA);
        IERC20(tokenB).transferFrom(msg.sender, address(this), amountB);

        if (totalLiquidity == 0) {
            liquidityMinted = _sqrt(amountA * amountB);
        } else {

            // Enforce price ratio
            require(
                amountB == (amountA * reserveB) / reserveA,
                "Ratio mismatch"
            );

            liquidityMinted = (amountA * totalLiquidity) / reserveA;
        }

        require(liquidityMinted > 0, "Insufficient liquidity minted");

        // Update LP tracking
        liquidity[msg.sender] += liquidityMinted;
        totalLiquidity += liquidityMinted;

        // Update reserves
        reserveA += amountA;
        reserveB += amountB;

        emit LiquidityAdded(
            msg.sender,
            amountA,
            amountB,
            liquidityMinted
        );
        return liquidityMinted;
    }

    function _sqrt(uint256 y) internal pure returns (uint256 z) {
        if (y > 3) {
            z = y;
            uint256 x = y / 2 + 1;
            while (x < z) {
                z = x;
                x = (y / x + x) / 2;
            }
        } else if (y != 0) {
            z = 1;
        }
    }

    function removeLiquidity(
        uint256 liquidityAmount
    ) external nonReentrant returns (uint256 amountA, uint256 amountB) {
        require(liquidityAmount > 0, "Invalid liquidity amount");
        require(
            liquidity[msg.sender] >= liquidityAmount,
            "Insufficient liquidity"
        );

        // Calculate proportional amounts
        amountA = (liquidityAmount * reserveA) / totalLiquidity;
        amountB = (liquidityAmount * reserveB) / totalLiquidity;

        require(amountA > 0 && amountB > 0, "Insufficient output amounts");

        // Update LP tracking
        liquidity[msg.sender] -= liquidityAmount;
        totalLiquidity -= liquidityAmount;

        // Update reserves
        reserveA -= amountA;
        reserveB -= amountB;

        // Transfer tokens back to user
        IERC20(tokenA).transfer(msg.sender, amountA);
        IERC20(tokenB).transfer(msg.sender, amountB);

        emit LiquidityRemoved(
            msg.sender,
            amountA,
            amountB,
            liquidityAmount
        );

        return (amountA, amountB);
    }

    function getAmountOut(
        uint256 amountIn,
        uint256 reserveIn,
        uint256 reserveOut
    ) public pure returns (uint256 amountOut) {
        require(amountIn > 0, "Invalid input amount");
        require(reserveIn > 0 && reserveOut > 0, "Invalid reserves");

        uint256 amountInWithFee = amountIn * 997;
        uint256 numerator = amountInWithFee * reserveOut;
        uint256 denominator = (reserveIn * 1000) + amountInWithFee;

        amountOut = numerator / denominator;
    }

    function swapAForB(
        uint256 amountAIn
    ) external nonReentrant returns (uint256 amountBOut) {
        require(amountAIn > 0, "Invalid input amount");

        // Calculate output amount
        amountBOut = getAmountOut(amountAIn, reserveA, reserveB);

        // Transfer token A from trader to pool
        IERC20(tokenA).transferFrom(
            msg.sender,
            address(this),
            amountAIn
        );

        // Transfer token B from pool to trader
        IERC20(tokenB).transfer(msg.sender, amountBOut);

        // Update reserves
        reserveA += amountAIn;
        reserveB -= amountBOut;

        emit Swap(
            msg.sender,
            tokenA,
            tokenB,
            amountAIn,
            amountBOut
        );

        return amountBOut;
    }

    function swapBForA(
        uint256 amountBIn
    ) external nonReentrant returns (uint256 amountAOut) {
        require(amountBIn > 0, "Invalid input amount");

        // Calculate output amount
        amountAOut = getAmountOut(amountBIn, reserveB, reserveA);

        // Transfer token B from trader to pool
        IERC20(tokenB).transferFrom(
            msg.sender,
            address(this),
            amountBIn
        );

        // Transfer token A from pool to trader
        IERC20(tokenA).transfer(msg.sender, amountAOut);

        // Update reserves
        reserveB += amountBIn;
        reserveA -= amountAOut;

        emit Swap(
            msg.sender,
            tokenB,
            tokenA,
            amountBIn,
            amountAOut
        );

        return amountAOut;
    }

    function getPrice() external view returns (uint256 price) {
        require(reserveA > 0, "No liquidity");
        price = reserveB / reserveA;
    }

    function getReserves()
        external
        view
        returns (uint256 _reserveA, uint256 _reserveB)
    {
        return (reserveA, reserveB);
    }

}
